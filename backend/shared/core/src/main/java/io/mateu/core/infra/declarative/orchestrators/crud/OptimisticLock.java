package io.mateu.core.infra.declarative.orchestrators.crud;

import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Version;
import io.mateu.uidl.interfaces.HttpRequest;
import java.lang.reflect.Field;
import java.util.Map;
import java.util.Optional;

/**
 * Optimistic locking over the entity's {@code @Version} field: {@link #checked} compares the
 * incoming entity's version against the stored one and throws {@link StaleEditException} when
 * someone else saved in between (unless the request carries {@code _forceOverwrite}, the conflict
 * dialog's explicit override), and {@link #bumped} increments the version before persisting. Both
 * return the entity to save — the same instance for a class, a rebuilt one for a RECORD, whose
 * fields are final — and both are no-ops for entities without a {@code @Version} field.
 *
 * <p>A <em>store-managed</em> version — a field carrying JPA's {@code jakarta.persistence.Version}
 * (or {@code javax.persistence.Version}, or Spring Data's {@code
 * org.springframework.data.annotation.Version}) — takes part in {@link #checked} exactly like
 * Mateu's own {@code @Version}, so a stale save opens the same conflict dialog and the overwrite
 * button adopts the stored version; but {@link #bumped} leaves it alone, because the persistence
 * provider increments it itself (bumping it here would make the provider see a version that is not
 * the stored one and reject every save). The annotations are matched by name, so core needs no JPA
 * dependency.
 */
public final class OptimisticLock {

  /** Signals a concurrent edit: the stored entity is newer than the one being saved. */
  public static class StaleEditException extends RuntimeException {
    public StaleEditException() {
      super("The record was modified by someone else while you were editing it");
    }

    /** Same, translating the persistence provider's own optimistic-lock failure. */
    public StaleEditException(Throwable cause) {
      super("The record was modified by someone else while you were editing it", cause);
    }
  }

  /** Version annotations whose field the persistence provider increments by itself. */
  private static final java.util.Set<String> STORE_MANAGED_VERSIONS =
      java.util.Set.of(
          "jakarta.persistence.Version",
          "javax.persistence.Version",
          "org.springframework.data.annotation.Version");

  private OptimisticLock() {}

  public static Optional<Field> versionField(Class<?> entityClass) {
    for (Class<?> current = entityClass;
        current != null && current != Object.class;
        current = current.getSuperclass()) {
      for (Field field : current.getDeclaredFields()) {
        if (MetaAnnotations.isPresent(field, Version.class) || isStoreManaged(field)) {
          field.setAccessible(true);
          return Optional.of(field);
        }
      }
    }
    return Optional.empty();
  }

  /**
   * Whether the version field is incremented by the persistence provider (JPA / Spring Data
   * {@code @Version}) rather than by Mateu.
   */
  public static boolean isStoreManaged(Field field) {
    for (var annotation : field.getAnnotations()) {
      if (STORE_MANAGED_VERSIONS.contains(annotation.annotationType().getName())) {
        return true;
      }
    }
    return false;
  }

  /**
   * Compares {@code incoming}'s version with {@code stored}'s and answers the entity to save: the
   * same instance with its version set to the one the write continues from (the stored one), or —
   * for a record, whose fields are final — a NEW record built with that version. Throws {@link
   * StaleEditException} when the stored record is newer, unless the request carries {@code
   * _forceOverwrite} (then the stored version is adopted). Save what this returns, never {@code
   * incoming}.
   */
  public static <T> T checked(T incoming, Optional<T> stored, HttpRequest httpRequest) {
    if (incoming == null || stored.isEmpty()) {
      return incoming;
    }
    var field = versionField(incoming.getClass());
    if (field.isEmpty()) {
      return incoming;
    }
    // the @Version field is setAccessible(true) in versionField, so IllegalAccessException is
    // effectively unreachable — wrapped so callers don't need @SneakyThrows.
    try {
      Object storedVersion = field.get().get(stored.get());
      if (forceOverwrite(httpRequest)) {
        // the user chose to overwrite from the conflict dialog: adopt the STORED version so the
        // bump below moves it forward instead of resurrecting the stale one
        return withVersion(incoming, field.get(), storedVersion);
      }
      Object incomingVersion = field.get().get(incoming);
      if (incomingVersion != null
          && storedVersion != null
          && isNewer(storedVersion, incomingVersion)) {
        throw new StaleEditException();
      }
      // not stale (or nothing to compare: the form did not carry the version, or the row has none
      // yet): the version the record is saved from is the STORED one, never none. The client's
      // copy only answers "did you see the latest?" — a version AHEAD of the stored one (an
      // inline-edited or crafted 999) used to be saved and bumped to 1000
      return withVersion(incoming, field.get(), storedVersion);
    } catch (IllegalAccessException e) {
      throw new RuntimeException(e);
    }
  }

  /** Numbers compare numerically whatever their type; JPA timestamp versions as Comparables. */
  @SuppressWarnings({"unchecked", "rawtypes"})
  private static boolean isNewer(Object stored, Object incoming) {
    if (stored instanceof Number storedNumber && incoming instanceof Number incomingNumber) {
      return storedNumber.longValue() > incomingNumber.longValue();
    }
    if (stored instanceof Comparable comparable && stored.getClass().isInstance(incoming)) {
      return comparable.compareTo(incoming) > 0;
    }
    return !stored.equals(incoming);
  }

  /**
   * The check of an editor the application saves itself ({@code Editable}): refuses the save when
   * the editor {@code stored} answers now is newer than the one the form was opened with. The
   * request it answers no longer names the version, so the application is handed the stored one
   * (also on an overwrite the user confirmed): a store that compares versions itself goes on
   * working. Moving it forward is the application's, as the rest of the save is.
   */
  @SuppressWarnings("unchecked")
  public static HttpRequest checkedEditor(Object stored, HttpRequest httpRequest) {
    var field = stored == null ? Optional.<Field>empty() : versionField(stored.getClass());
    var posted = field.isEmpty() ? null : CrudFormState.of(httpRequest).get(field.get().getName());
    if (posted == null) {
      return httpRequest;
    }
    var name = field.get().getName();
    var current = io.mateu.core.infra.declarative.FormViewModel.toMap(stored).get(name);
    if (current != null && !forceOverwrite(httpRequest) && isPostedStale(current, posted)) {
      throw new StaleEditException();
    }
    var rq = httpRequest.runActionRq();
    var inForm =
        rq.parameters() != null && rq.parameters().get("initiatorState") instanceof Map<?, ?>;
    var state =
        new java.util.LinkedHashMap<String, Object>(
            inForm
                ? (Map<String, Object>) rq.parameters().get("initiatorState")
                : (Map<String, Object>) rq.componentState());
    state.remove(name);
    if (!inForm) {
      return io.mateu.core.domain.RequestOverride.withRunActionRq(
          httpRequest, io.mateu.core.domain.RequestOverride.copy(rq, state, null));
    }
    var parameters = new java.util.LinkedHashMap<String, Object>(rq.parameters());
    parameters.put("initiatorState", state);
    return io.mateu.core.domain.RequestOverride.withRunActionRq(
        httpRequest, io.mateu.core.domain.RequestOverride.copy(rq, null, parameters));
  }

  /** A number may come back as text; any other version is the one that was sent, or it is not. */
  private static boolean isPostedStale(Object current, Object posted) {
    try {
      return new java.math.BigDecimal(current.toString())
              .compareTo(new java.math.BigDecimal(posted.toString()))
          > 0;
    } catch (NumberFormatException notNumbers) {
      return !current.toString().equals(posted.toString());
    }
  }

  /**
   * Answers {@code entity} with its Mateu {@code @Version} moved one forward: the same instance, or
   * — for a record — a new record built with the next version. A store-managed version and a
   * version that is not a number are left alone. Save what this returns, never {@code entity}.
   */
  public static <T> T bumped(T entity) {
    if (entity == null) {
      return null;
    }
    var field = versionField(entity.getClass());
    if (field.isEmpty() || isStoreManaged(field.get())) {
      return entity;
    }
    try {
      Object current = field.get().get(entity);
      if (!(current instanceof Number number)) {
        return entity;
      }
      long version = number.longValue();
      var type = field.get().getType();
      // not a conditional expression: its numeric promotion would turn the int into a long
      Object next;
      if (type == int.class || type == Integer.class) {
        next = Integer.valueOf((int) (version + 1));
      } else {
        next = Long.valueOf(version + 1);
      }
      return withVersion(entity, field.get(), next);
    } catch (IllegalAccessException e) {
      throw new RuntimeException(e);
    }
  }

  /**
   * @deprecated mutates {@code incoming}, which a record refuses; use {@link #checked} and save
   *     what it returns.
   */
  @Deprecated(since = "3.0.21", forRemoval = true)
  public static <T> void check(T incoming, Optional<T> stored, HttpRequest httpRequest) {
    requireSame(incoming, checked(incoming, stored, httpRequest), "checked");
  }

  /**
   * @deprecated mutates {@code entity}, which a record refuses; use {@link #bumped} and save what
   *     it returns.
   */
  @Deprecated(since = "3.0.21", forRemoval = true)
  public static <T> void bump(T entity) {
    requireSame(entity, bumped(entity), "bumped");
  }

  private static void requireSame(Object given, Object answered, String replacement) {
    if (given != answered) {
      throw new IllegalStateException(
          given.getClass().getName()
              + " is a record: its version cannot be changed in place — use OptimisticLock."
              + replacement
              + "(…) and save the entity it returns");
    }
  }

  /**
   * {@code entity} with {@code field} holding {@code value}: set in place on a class; a record's
   * fields are final, so a record is rebuilt through its canonical constructor with every other
   * component as it was.
   */
  static <T> T withVersion(T entity, Field field, Object value) throws IllegalAccessException {
    if (!entity.getClass().isRecord()) {
      field.set(entity, value);
      return entity;
    }
    var replacement = new java.util.HashMap<String, Object>();
    replacement.put(field.getName(), value);
    return io.mateu.core.domain.Records.with(entity, replacement);
  }

  /**
   * Stamped on both conflict-dialog buttons: the action they re-dispatch answers by closing the
   * dialog too (see {@link Crud#handleAction}). Without it the dialog stayed open over the result.
   */
  public static final String FROM_CONFLICT_DIALOG = "_conflictDialog";

  /** Whether this request was dispatched by a conflict-dialog button. */
  public static boolean fromConflictDialog(HttpRequest httpRequest) {
    var parameters = httpRequest == null ? null : httpRequest.runActionRq().parameters();
    return parameters != null
        && Boolean.TRUE.equals(toBoolean(parameters.get(FROM_CONFLICT_DIALOG)));
  }

  /** The edit form's state as this request carried it ({@link CrudFormState}). */
  public static java.util.Map<String, Object> editorState(HttpRequest httpRequest) {
    return CrudFormState.of(httpRequest);
  }

  /**
   * @see #conflictDialog(String, String, String, java.util.Map, java.util.Map, HttpRequest)
   */
  public static io.mateu.uidl.data.Dialog conflictDialog(
      String text,
      String reloadActionId,
      String overwriteActionId,
      java.util.Map<String, Object> overwriteParameters) {
    return conflictDialog(text, reloadActionId, overwriteActionId, overwriteParameters, null, null);
  }

  /**
   * The conflict dialog: reload (discard my changes and see theirs) or overwrite (my version wins,
   * explicitly — the overwrite button re-dispatches the save action with {@code _forceOverwrite}
   * merged into its parameters).
   *
   * <p>The dialog is added to the crud component, NOT to the form that was saved, so its buttons
   * dispatch from the crud and send the crud's state: no id, no fields. Whatever the re-dispatched
   * action needs from the form travels in {@code carried} — merged into BOTH buttons' parameters
   * (the editor's {@code initiatorState}) — and {@link #FROM_CONFLICT_DIALOG} makes the answer
   * close the dialog. Texts are English, through the app's Translator.
   */
  public static io.mateu.uidl.data.Dialog conflictDialog(
      String text,
      String reloadActionId,
      String overwriteActionId,
      java.util.Map<String, Object> overwriteParameters,
      java.util.Map<String, Object> carried,
      HttpRequest httpRequest) {
    var reloadParameters = new java.util.LinkedHashMap<String, Object>();
    reloadParameters.put(FROM_CONFLICT_DIALOG, true);
    if (carried != null) {
      reloadParameters.putAll(carried);
    }
    var parameters = new java.util.LinkedHashMap<String, Object>(reloadParameters);
    parameters.put("_forceOverwrite", true);
    if (overwriteParameters != null) {
      parameters.putAll(overwriteParameters);
    }
    return io.mateu.uidl.data.Dialog.builder()
        .headerTitle(
            io.mateu.core.infra.declarative.BuiltInTexts.translate(
                "Modified by another user", httpRequest))
        .content(
            io.mateu.uidl.data.VerticalLayout.builder()
                .content(
                    java.util.List.of(
                        io.mateu.uidl.data.Text.builder()
                            .text(
                                io.mateu.core.infra.declarative.BuiltInTexts.translate(
                                    text, httpRequest))
                            .build(),
                        io.mateu.uidl.data.HorizontalLayout.builder()
                            .content(
                                java.util.List.of(
                                    io.mateu.uidl.data.Button.builder()
                                        .label(
                                            io.mateu.core.infra.declarative.BuiltInTexts.translate(
                                                "Reload", httpRequest))
                                        .actionId(reloadActionId)
                                        .parameters(reloadParameters)
                                        .build(),
                                    io.mateu.uidl.data.Button.builder()
                                        .label(
                                            io.mateu.core.infra.declarative.BuiltInTexts.translate(
                                                "Overwrite", httpRequest))
                                        .buttonStyle(io.mateu.uidl.data.ButtonStyle.primary)
                                        .actionId(overwriteActionId)
                                        .parameters(parameters)
                                        .build()))
                            .style("justify-content: flex-end; gap: 0.5rem;")
                            .build()))
                .build())
        .width("30rem")
        .build();
  }

  private static boolean forceOverwrite(HttpRequest httpRequest) {
    var parameters = httpRequest.runActionRq().parameters();
    return parameters != null && Boolean.TRUE.equals(toBoolean(parameters.get("_forceOverwrite")));
  }

  private static Boolean toBoolean(Object value) {
    if (value instanceof Boolean bool) {
      return bool;
    }
    return value != null && "true".equalsIgnoreCase(value.toString());
  }
}
