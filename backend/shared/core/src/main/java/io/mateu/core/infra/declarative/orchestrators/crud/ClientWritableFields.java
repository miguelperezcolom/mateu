package io.mateu.core.infra.declarative.orchestrators.crud;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import io.mateu.core.domain.FieldAccess;
import io.mateu.core.domain.out.componentmapper.PageFormBuilder;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.GeneratedValue;
import io.mateu.uidl.annotations.Version;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Mass-assignment protection for a save: the state the browser posts may only change what the form
 * let the user change. A field the editor rendered READ-ONLY for this request ({@code ReadOnly},
 * {@code EditableOnlyWhenCreating} on an edit, a {@code ReadOnlySupplier}, a {@code ReadOnlyUnless}
 * the caller does not satisfy), did not render at all ({@code HiddenInEditor} / {@code
 * HiddenInCreate}, an {@code EyesOnly} the caller does not satisfy), and on an edit the record's
 * id, takes its value from the server — the loaded record on an edit, the fresh creation form on a
 * create — whatever the request carries. The same holds INSIDE nested objects.
 *
 * <p>Without it, {@code POST route=/products/P-001/edit actionId=save state={"id":"P-001-X",…}}
 * saved a NEW row P-001-X next to P-001 — with a database store, an insert (or an overwrite of
 * another row) of a record the user never opened — and answered with a url under the wrong mount.
 *
 * <p>Left to the client on purpose: the optimistic-lock {@code @Version} (the save compares it), a
 * {@code @GeneratedValue} on a create (the server generated it for the form being saved).
 */
@io.mateu.uidl.annotations.Internal
public final class ClientWritableFields {

  private ClientWritableFields() {}

  /**
   * {@code state} with every field the form did not let the user write replaced by its value in
   * {@code baseline} (a state-shaped map of the server's own instance), or removed when the
   * baseline has none.
   */
  static Map<String, Object> restrict(
      Class<?> entityClass,
      Map<String, Object> state,
      Object baselineInstance,
      Map<String, Object> baseline,
      String idField,
      boolean creation,
      HttpRequest httpRequest) {
    if (state == null) {
      return null;
    }
    // a dotted key (pay.salary) names no field here, so the loop below never looked at it, and the
    // save then wrote it — as the SERVER — through pay's getter, past every nested guard (J2)
    var restricted =
        new LinkedHashMap<>(
            FlattenedNames.within(
                entityClass,
                FieldAccess.withoutDottedKeys(state),
                baselineInstance,
                baseline,
                httpRequest));
    for (Field field : getAllFields(entityClass)) {
      if (Modifier.isStatic(field.getModifiers())) {
        continue;
      }
      var name = field.getName();
      if (!isServerOwned(entityClass, field, baselineInstance, idField, creation, httpRequest)) {
        // writable itself, but what it nests may not be (an @Inline Pay's @ReadOnlyUnless salary)
        if (restricted.get(name) != null) {
          restricted.put(
              name,
              HeldObjects.of(
                  field,
                  restricted.get(name),
                  baseline != null ? baseline.get(name) : null,
                  baselineInstance,
                  creation,
                  httpRequest));
        }
        continue;
      }
      if (baseline != null && baseline.containsKey(name)) {
        restricted.put(name, baseline.get(name));
      } else {
        restricted.remove(name);
      }
      // nor by the flattened name of what is inside it (pay-salary)
      restricted.keySet().removeIf(key -> key != null && key.startsWith(name + "-"));
    }
    return restricted;
  }

  /** What was typed for a new {@code type}, each value in the object whose input it was. */
  public static Map<String, Object> withItsInputs(
      Class<?> type, Map<String, Object> typed, HttpRequest httpRequest) {
    return typed == null ? null : FlattenedNames.within(type, typed, null, null, httpRequest);
  }

  /** A row's {@code values} with what the inputs of the objects in it are drawn with. */
  public static Map<String, Object> forItsInputs(
      Class<?> type, Map<String, Object> values, HttpRequest httpRequest) {
    var out = new LinkedHashMap<>(values);
    FlattenedNames.inputs(type, values, httpRequest).forEach(out::putIfAbsent);
    return out;
  }

  /** What was {@code edited} of a row that said {@code was}, each value in the object it is of. */
  public static Map<String, Object> fromItsInputs(
      Class<?> type, Map<String, Object> edited, Map<String, Object> was, HttpRequest httpRequest) {
    return FlattenedNames.edited(type, edited, was, httpRequest);
  }

  /**
   * The entity a save stores: {@code posted} with the fields the form did not let the user write
   * taken from {@code baselineInstance} (see {@link #restrict}), laid over the baseline so the
   * fields the posted state does not carry keep their values, and built as the SERVER — the
   * protected fields now carry the stored values, which the client-state filter would otherwise
   * drop as if the client had sent them, erasing them (GA review: an edit by a user who cannot see
   * an {@code @EyesOnly} field blanked it).
   */
  @SuppressWarnings("unchecked")
  public static <T> T entityFor(
      Class<T> declared,
      Map<String, Object> posted,
      Object baselineInstance,
      String idField,
      boolean creation,
      HttpRequest httpRequest) {
    // the stored one may be of a class that extends the declared one: it keeps being of it
    var entityClass = (Class<T>) HeldObjects.classOf(declared, baselineInstance);
    var baseline =
        baselineInstance == null
            ? null
            : io.mateu.core.infra.declarative.FormViewModel.toMap(baselineInstance);
    var restricted =
        restrict(
            entityClass,
            posted == null ? Map.of() : posted,
            baselineInstance,
            baseline,
            idField,
            creation,
            httpRequest);
    var merged = new LinkedHashMap<String, Object>();
    if (baseline != null) {
      for (var field : getAllFields(baselineInstance.getClass())) {
        if (!Modifier.isStatic(field.getModifiers())
            && !neverTravels(field)
            && HeldObjects.isStoredEmpty(field, baselineInstance)) {
          merged.put(field.getName(), null);
        }
      }
      merged.putAll(baseline);
    }
    merged.putAll(restricted);
    merged.putAll(parentOf(entityClass, creation ? null : baselineInstance, httpRequest));
    T entity =
        FieldAccess.asServer(
            () ->
                (T)
                    io.mateu.uidl.interfaces.MateuInstanceFactory.newInstance(
                        entityClass, merged, httpRequest));
    return keepUntravelled(entity, baselineInstance);
  }

  /**
   * The parent the list's page fixes, for the fields the record has of the same names. Not over the
   * one {@code stored} has already, when the caller may not change it: a zero or an empty text is
   * one too.
   */
  private static Map<String, Object> parentOf(
      Class<?> record, Object stored, HttpRequest httpRequest) {
    var parent =
        new LinkedHashMap<>(
            io.mateu.core.domain.out.componentmapper.ScopeSeals.parentOfRecords(httpRequest));
    parent.keySet().retainAll(getAllFields(record).stream().map(f -> f.getName()).toList());
    if (stored != null && !parent.isEmpty()) {
      for (var field : getAllFields(stored.getClass())) {
        if (parent.containsKey(field.getName())
            && !FieldAccess.mayWrite(stored, field, httpRequest)
            && FieldAccess.valueIn(field, stored) != null) {
          parent.remove(field.getName());
        }
      }
    }
    return parent;
  }

  /**
   * Runs an app-written save or create ({@code Editable.save}, {@code Creatable.create}) with the
   * request's posted form state replaced by what the form let the user write laid over {@code
   * baselineInstance} (the record {@code edit(id)} answers, the fresh {@code creationForm()}), and
   * with the state read as the SERVER's, so the app's {@code getComponentState(...)} sees the
   * baseline's protected values instead of losing them — never a blank object filled from client
   * state.
   */
  @SuppressWarnings("unchecked")
  public static <T> T runWithWritableState(
      HttpRequest httpRequest,
      Class<?> formClass,
      Object baselineInstance,
      String idField,
      boolean creation,
      java.util.function.Function<HttpRequest, T> work) {
    var rq = httpRequest.runActionRq();
    if (rq == null || formClass == null) {
      return work.apply(httpRequest);
    }
    var parameters = rq.parameters();
    var bubbled =
        parameters != null && parameters.get("initiatorState") instanceof Map<?, ?> m
            ? (Map<String, Object>) m
            : null;
    var posted = bubbled != null ? bubbled : rq.componentState();
    var baseline =
        baselineInstance == null
            ? null
            : io.mateu.core.infra.declarative.FormViewModel.toMap(baselineInstance);
    var restricted =
        restrict(
            formClass,
            posted == null ? Map.of() : posted,
            baselineInstance,
            baseline,
            idField,
            creation,
            httpRequest);
    var merged = new LinkedHashMap<String, Object>();
    if (baseline != null) {
      for (var field : getAllFields(baselineInstance.getClass())) {
        if (!Modifier.isStatic(field.getModifiers())
            && !neverTravels(field)
            && HeldObjects.isStoredEmpty(field, baselineInstance)) {
          merged.put(field.getName(), null);
        }
      }
      merged.putAll(baseline);
    }
    merged.putAll(restricted);
    merged.putAll(parentOf(formClass, creation ? null : baselineInstance, httpRequest));
    io.mateu.dtos.RunActionRqDto copy;
    if (bubbled != null) {
      var newParameters = new LinkedHashMap<String, Object>(parameters);
      newParameters.put("initiatorState", merged);
      copy = io.mateu.core.domain.RequestOverride.copy(rq, null, newParameters);
    } else {
      copy = io.mateu.core.domain.RequestOverride.copy(rq, merged, null);
    }
    var narrowed = io.mateu.core.domain.RequestOverride.withRunActionRq(httpRequest, copy);
    return FieldAccess.asServer(() -> work.apply(narrowed));
  }

  /**
   * {@code posted} (a record as a client sent it, with no server record to lay it over) without
   * every field the caller could not have written in the editor ({@code creation} = the creation
   * form): read-only, hidden, locked by permission, the technical id of a create, the id of an
   * edit. What an offline push may take from a device.
   */
  public static Map<String, Object> clientWritable(
      Class<?> entityClass, Map<String, Object> posted, boolean creation, HttpRequest httpRequest) {
    return restrict(
        entityClass,
        posted == null ? Map.of() : posted,
        null,
        null,
        declaredIdOf(entityClass),
        creation,
        httpRequest);
  }

  /** The declared id of a form ({@code @PrimaryKey}, else a field named {@code id}), or null. */
  public static String declaredIdOf(Class<?> type) {
    String named = null;
    for (var field : getAllFields(type)) {
      if (MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.PrimaryKey.class)) {
        return field.getName();
      }
      if ("id".equals(field.getName())) {
        named = "id";
      }
    }
    return named;
  }

  /**
   * An inline-edited row as posted, narrowed to the CELLS of the grid: a field the listing does not
   * draw as a column ({@code @Hidden}, {@code @HiddenInList}, the {@code @Details} pane, a menu, a
   * collection, one hidden from the caller) was never editable in place, so a row naming it is not
   * an edit of it.
   */
  public static Map<String, Object> gridCells(
      Class<?> entityClass, Map<String, Object> row, HttpRequest httpRequest) {
    if (row == null) {
      return null;
    }
    var cells = new LinkedHashMap<String, Object>();
    for (Field field : getAllFields(entityClass)) {
      var name = field.getName();
      if (row.containsKey(name)
          && !Modifier.isStatic(field.getModifiers())
          && (MetaAnnotations.isPresent(field, Version.class)
              || OptimisticLock.isStoreManaged(field))) {
        // never a cell, but the guard of the edit: the conflict check compares the row's copy (a
        // @Hidden version dropped here made every stale inline edit save over the newer record)
        cells.put(name, row.get(name));
        continue;
      }
      if (!row.containsKey(name)
          || Modifier.isStatic(field.getModifiers())
          || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Hidden.class)
          || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.HiddenInList.class)
          || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Details.class)
          || MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Menu.class)
          || java.util.Collection.class.isAssignableFrom(field.getType())
          || !FieldAccess.isShown(entityClass, field, httpRequest)) {
        continue;
      }
      cells.put(name, row.get(name));
    }
    return cells;
  }

  private static boolean isServerOwned(
      Class<?> type,
      Field field,
      Object baselineInstance,
      String idField,
      boolean creation,
      HttpRequest rq) {
    if (MetaAnnotations.isPresent(field, Version.class) || OptimisticLock.isStoreManaged(field)) {
      return false; // the client's copy is what the conflict check compares
    }
    if (!creation && field.getName().equals(idField)) {
      return true; // an edit saves the record it loaded, never another one
    }
    if (creation && MetaAnnotations.isPresent(field, GeneratedValue.class)) {
      return false; // generated by the server for the form being saved
    }
    if (creation
        && field
            .getName()
            .equals(
                io.mateu.core.domain.out.componentmapper.TechnicalId.of(
                    baselineInstance != null
                        ? baselineInstance.getClass()
                        : field.getDeclaringClass()))) {
      return true; // a technical id: the store assigns it, the creation form has no input for it
    }
    // a field the caller may not write — hidden from them (@EyesOnly), locked (@ReadOnlyUnless,
    // @DisabledUnless) — keeps the stored value: it never reached their form, so its absence in
    // the posted state is not an edit
    return !FieldAccess.mayWrite(type, field, rq)
        || PageFormBuilder.isReadOnly(field, baselineInstance, creation, rq)
        || PageFormBuilder.isHiddenInEditor(field, creation)
        // never an input of the form: an unconditional @Hidden (tenant, owner, created-by), or a
        // field that never travels at all (@JsonIgnore, transient) — a value posted for it is a
        // forgery, not an edit (GA round 2, N5)
        || unconditionallyHidden(field)
        || neverTravels(field);
  }

  static boolean unconditionallyHidden(Field field) {
    var hidden = MetaAnnotations.find(field, io.mateu.uidl.annotations.Hidden.class);
    return hidden != null && (hidden.value() == null || hidden.value().isBlank());
  }

  /** A field the state never carries: Jackson does not serialise it, so no form ever shows it. */
  static boolean neverTravels(Field field) {
    if (Modifier.isTransient(field.getModifiers())) {
      return true;
    }
    var ignored = MetaAnnotations.find(field, com.fasterxml.jackson.annotation.JsonIgnore.class);
    return ignored != null && ignored.value();
  }

  /**
   * The fields of {@code entity} the state never carries ({@link #neverTravels}) copied from {@code
   * baselineInstance}: a state-shaped baseline has no entry for them, so the rebuilt entity came
   * back with their initializers — a secret hash or a lazy collection blanked by every ordinary
   * edit (GA round 2, N4). A record cannot be changed once built, so it is rebuilt with them.
   */
  private static <T> T keepUntravelled(T entity, Object baselineInstance) {
    if (entity == null
        || baselineInstance == null
        || entity == baselineInstance
        || !entity.getClass().isInstance(baselineInstance)) {
      return entity;
    }
    if (entity.getClass().isRecord()) {
      var kept = new LinkedHashMap<String, Object>();
      for (var component : io.mateu.core.domain.Records.components(entity.getClass())) {
        try {
          var field = entity.getClass().getDeclaredField(component.getName());
          if (neverTravels(field)) {
            kept.put(component.getName(), component.getAccessor().invoke(baselineInstance));
          }
        } catch (ReflectiveOperationException | RuntimeException e) {
          // not reachable (a module boundary): left as built
        }
      }
      return kept.isEmpty() ? entity : io.mateu.core.domain.Records.with(entity, kept);
    }
    for (Field field : getAllFields(entity.getClass())) {
      var modifiers = field.getModifiers();
      if (Modifier.isStatic(modifiers)
          || Modifier.isFinal(modifiers)
          || io.mateu.core.application.security.WireTypes.isInjected(field)
          || io.mateu.core.infra.reflection.read.HolderFieldChecker.isNonDataHolder(field)
          || !neverTravels(field)) {
        continue;
      }
      try {
        field.setAccessible(true);
        field.set(entity, FieldAccess.valueIn(field, baselineInstance));
      } catch (ReflectiveOperationException | RuntimeException e) {
        // not reachable (a module boundary): left as built
      }
    }
    return entity;
  }
}
