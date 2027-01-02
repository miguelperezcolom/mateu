package io.mateu.core.domain.out.fragmentmapper.mappers;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;
import static io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods;

import io.mateu.core.domain.act.RowsOfField;
import io.mateu.core.domain.out.componentmapper.FieldActionsReader;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.InlineEditing;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.OnRowSelected;
import io.mateu.uidl.annotations.Searchable;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.fluent.Action;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.ParameterizedType;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;
import reactor.core.publisher.Flux;

public final class FieldActionCollector {

  private static boolean rowDecidesItsVisibility(Field listField) {
    try {
      var rowClass =
          io.mateu.uidl.reflection.GenericClassProvider.getGenericClass(
              listField, listField.getType(), "E");
      return rowClass != null
          && io.mateu.uidl.interfaces.VisibilitySupplier.class.isAssignableFrom(rowClass);
    } catch (RuntimeException e) {
      return false;
    }
  }

  /**
   * The action with the busy label its {@code @Button} / {@code @Toolbar} declares; the one of an
   * {@code @Action} wins.
   */
  public static Action withBusyLabelOf(java.lang.reflect.AnnotatedElement element, Action action) {
    if (action.busyLabel() != null && !action.busyLabel().isBlank()) {
      return action;
    }
    var button = MetaAnnotations.find(element, Button.class);
    var toolbar = MetaAnnotations.find(element, Toolbar.class);
    var label =
        button != null && !button.busyLabel().isBlank()
            ? button.busyLabel()
            : toolbar != null ? toolbar.busyLabel() : "";
    return label.isBlank() ? action : action.withBusyLabel(label);
  }

  static List<Action> collect(Object serverSideObject) {
    List<Action> fieldActions = new ArrayList<>();

    getAllFields(serverSideObject.getClass()).stream()
        .filter(field -> MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Action.class))
        .map(
            field ->
                withBusyLabelOf(
                    field,
                    ActionDtoMapper.mapToAction(
                            MetaAnnotations.find(field, io.mateu.uidl.annotations.Action.class))
                        .withId(field.getName())))
        .forEach(fieldActions::add);
    getAllMethods(serverSideObject.getClass()).stream()
        .filter(method -> MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Action.class))
        .map(
            method -> {
              Action action =
                  ActionDtoMapper.mapToAction(
                          MetaAnnotations.find(method, io.mateu.uidl.annotations.Action.class))
                      .withId(method.getName());
              // a listing's bulk button: its shortcut asks for the selection too
              var bulk =
                  MetaAnnotations.find(method, io.mateu.uidl.annotations.ListToolbarButton.class);
              if (bulk != null && bulk.rowsSelectedRequired()) {
                action = action.withRowsSelectedRequired(true);
              }
              // @Action says how the button BEHAVES (confirmation, timeout…) and @RestAction what
              // it CALLS: together, a confirmed call the browser makes itself. Dropping the
              // @RestAction here sent a confirmed REST call to a server instead — fatal in a static
              // bundle, where there is none.
              var rest = restActionOf(method);
              if (rest != null) {
                action = action.withRestAction(rest);
              }
              action = withBusyLabelOf(method, action);
              return isFluxReturning(method) ? action.withSse(true) : action;
            })
        .forEach(fieldActions::add);

    getAllFields(serverSideObject.getClass()).stream()
        .filter(field -> List.class.isAssignableFrom(field.getType()))
        // a transient list is not page data, so not an editable grid field
        .filter(field -> !java.lang.reflect.Modifier.isTransient(field.getModifiers()))
        // a list of components (a Foldout's List<Badge>, a List<Component>) is display, not rows
        .filter(field -> !isComponentList(field))
        .flatMap(
            field -> {
              String fieldName = field.getName();
              String fieldsToValidate = getConstrainedFieldNames(field);
              // the row editor re-built when a field its visibility depends on changes: only a
              // row that decides its own visibility has one (the wire of every other list is as
              // it was, on every backend)
              var suffixes =
                  rowDecidesItsVisibility(field)
                      ? Stream.of("_refresh-detail")
                      : Stream.<String>empty();
              return Stream.concat(
                      Stream.of(
                          "_create",
                          "_create-and-stay",
                          "_add",
                          "_select",
                          "_selected",
                          "_prev",
                          "_next",
                          "_save",
                          "_remove",
                          "_move-up",
                          "_move-down",
                          "_cancel"),
                      suffixes)
                  .filter(suffix -> RowsOfField.allows(field, suffix))
                  .map(
                      suffix -> {
                        boolean needsValidation =
                            suffix.equals("_create")
                                || suffix.equals("_create-and-stay")
                                || suffix.equals("_save");
                        // the editor re-built on a value change is a read: no veil, no
                        // exclusivity (the latest change wins)
                        boolean refresh = suffix.equals("_refresh-detail");
                        return Action.builder()
                            .id(fieldName + suffix)
                            .background(refresh)
                            .idempotent(refresh)
                            .validationRequired(needsValidation)
                            .fieldsToValidate(needsValidation ? fieldsToValidate : null)
                            .build();
                      });
            })
        .forEach(fieldActions::add);

    // Register the developer action a grid field binds to row selection (@OnRowSelected), so the
    // event dispatched on row click is claimed and sent to the server (otherwise it bubbles
    // unhandled).
    getAllFields(serverSideObject.getClass()).stream()
        .filter(field -> MetaAnnotations.isPresent(field, OnRowSelected.class))
        .map(
            field ->
                Action.builder()
                    .id(MetaAnnotations.find(field, OnRowSelected.class).value())
                    .build())
        .forEach(fieldActions::add);

    // A field's own actions (@FieldAction): the buttons drawn with it.
    getAllFields(serverSideObject.getClass()).stream()
        .flatMap(
            field ->
                FieldActionsReader.of(field).stream().map(a -> FieldActionsReader.idOf(field, a)))
        .map(id -> Action.builder().id(id).build())
        .forEach(fieldActions::add);

    // A multilingual field's machine translation (translate-<field>): only while a translator is
    // registered, as the field's translateActionId attribute (MultilingualAttributes). A read:
    // nothing on the server changes, so it can be repeated and claims no exclusive slot.
    if (!io.mateu.core.infra.multilingual.TextTranslators.registered().isEmpty()) {
      getAllFields(serverSideObject.getClass()).stream()
          .filter(
              field -> {
                var multilingual =
                    MetaAnnotations.find(field, io.mateu.uidl.annotations.Multilingual.class);
                return multilingual != null && multilingual.translatable();
              })
          .map(
              field ->
                  Action.builder()
                      .id(
                          io.mateu.core.infra.multilingual.MultilingualAttributes.ACTION_PREFIX
                              + field.getName())
                      .idempotent(true)
                      .build())
          .forEach(fieldActions::add);
    }

    // Register the per-column lookup search action for inline-editing grids, so a @Lookup cell's
    // combo box can search remotely (routed to SearchFieldActionRunner as search-<field>-<column>).
    getAllFields(serverSideObject.getClass()).stream()
        .filter(field -> List.class.isAssignableFrom(field.getType()))
        .filter(field -> MetaAnnotations.isPresent(field, InlineEditing.class))
        .map(field -> Action.builder().id("search-" + field.getName() + "-*").build())
        .forEach(fieldActions::add);

    getAllFields(serverSideObject.getClass()).stream()
        .filter(field -> MetaAnnotations.isPresent(field, Lookup.class))
        .filter(field -> !MetaAnnotations.find(field, Lookup.class).bubble())
        .map(field -> Action.builder().id("search-" + field.getName()).build())
        .forEach(fieldActions::add);

    getAllFields(serverSideObject.getClass()).stream()
        .filter(field -> MetaAnnotations.isPresent(field, Searchable.class))
        .filter(field -> !MetaAnnotations.find(field, Searchable.class).bubble())
        .map(field -> Action.builder().id("code-" + field.getName()).build())
        .forEach(fieldActions::add);

    getAllFields(serverSideObject.getClass()).stream()
        .filter(field -> MetaAnnotations.isPresent(field, Searchable.class))
        .filter(field -> !MetaAnnotations.find(field, Searchable.class).bubble())
        .map(field -> Action.builder().id("codesearch-" + field.getName()).build())
        .forEach(fieldActions::add);

    getAllFields(serverSideObject.getClass()).stream()
        .filter(
            field ->
                !MetaAnnotations.isPresent(field, io.mateu.uidl.annotations.Action.class)
                    && (MetaAnnotations.isPresent(field, Button.class)
                        || MetaAnnotations.isPresent(field, Toolbar.class)))
        .map(
            field ->
                withBusyLabelOf(
                    field, Action.builder().id(field.getName()).validationRequired(true).build()))
        .forEach(fieldActions::add);
    getAllMethods(serverSideObject.getClass()).stream()
        .filter(
            method ->
                !MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Action.class)
                    && (MetaAnnotations.isPresent(method, Button.class)
                        || MetaAnnotations.isPresent(method, Toolbar.class)))
        .map(
            method ->
                withBusyLabelOf(
                    method,
                    Action.builder()
                        .id(method.getName())
                        // a bulk-bar action works on the grid's selected rows: no submit of the
                        // form
                        .validationRequired(!isBulkBarAction(method))
                        .sse(isFluxReturning(method))
                        .restAction(restActionOf(method))
                        .build()))
        .forEach(fieldActions::add);
    // A page-level @Fab method is a floating button the browser can only SEND if the page
    // advertises its action: without this every page FAB was a dead click ("action … was
    // requested but no component on the page handles it"). Not validated: a FAB is a page-wide
    // shortcut (new, help…), not a submit of the form under it.
    getAllMethods(serverSideObject.getClass()).stream()
        .filter(
            method ->
                !MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Action.class)
                    && !MetaAnnotations.isPresent(method, Button.class)
                    && !MetaAnnotations.isPresent(method, Toolbar.class)
                    && MetaAnnotations.isPresent(method, io.mateu.uidl.annotations.Fab.class))
        .map(
            method ->
                Action.builder()
                    .id(method.getName())
                    .validationRequired(false)
                    .sse(isFluxReturning(method))
                    .build())
        .forEach(fieldActions::add);

    return fieldActions;
  }

  /**
   * The client-side REST descriptor when the method carries {@code @RestAction} (headers parsed
   * from "Name: Value" strings); null otherwise — the button then dispatches to the Mateu server as
   * usual.
   */
  private static io.mateu.uidl.data.RestAction restActionOf(java.lang.reflect.Method method) {
    var a = MetaAnnotations.find(method, io.mateu.uidl.annotations.RestAction.class);
    if (a == null) {
      return null;
    }
    var headers = new java.util.LinkedHashMap<String, String>();
    for (String h : a.headers()) {
      int i = h.indexOf(':');
      if (i > 0) {
        headers.put(h.substring(0, i).trim(), h.substring(i + 1).trim());
      }
    }
    var source =
        io.mateu.uidl.data.RestDataSource.builder()
            .ref(a.source())
            .url(a.url())
            .method(io.mateu.core.domain.DeclaredRestMethod.of(a.source(), a.method(), "POST"))
            .headers(headers)
            .body(a.body())
            .proxy(a.proxy())
            .build();
    return new io.mateu.uidl.data.RestAction(
        source,
        a.successMessage().isEmpty() ? null : a.successMessage(),
        a.resultPath().isEmpty() ? null : a.resultPath(),
        a.successRoute().isEmpty() ? null : a.successRoute(),
        a.forEachSelectedRow());
  }

  private static String getConstrainedFieldNames(Field listField) {
    if (!(listField.getGenericType() instanceof ParameterizedType pt)) {
      return null;
    }
    var typeArg = pt.getActualTypeArguments()[0];
    if (!(typeArg instanceof Class<?> elementClass)) {
      return null;
    }
    String names =
        Arrays.stream(elementClass.getDeclaredFields())
            .filter(FieldActionCollector::hasValidationConstraint)
            .map(Field::getName)
            .reduce((a, b) -> a + "," + b)
            .orElse(null);
    return names;
  }

  private static boolean hasValidationConstraint(Field field) {
    return MetaAnnotations.isPresent(field, NotEmpty.class)
        || MetaAnnotations.isPresent(field, jakarta.validation.constraints.NotBlank.class)
        || MetaAnnotations.isPresent(field, NotNull.class)
        || MetaAnnotations.isPresent(field, Min.class)
        || MetaAnnotations.isPresent(field, Max.class)
        || MetaAnnotations.isPresent(field, Size.class)
        || MetaAnnotations.isPresent(field, Pattern.class)
        || MetaAnnotations.isPresent(field, jakarta.validation.constraints.Email.class)
        || MetaAnnotations.isPresent(field, jakarta.validation.constraints.Positive.class)
        || MetaAnnotations.isPresent(field, jakarta.validation.constraints.PositiveOrZero.class)
        || MetaAnnotations.isPresent(field, jakarta.validation.constraints.Negative.class)
        || MetaAnnotations.isPresent(field, jakarta.validation.constraints.NegativeOrZero.class)
        || MetaAnnotations.isPresent(field, jakarta.validation.constraints.DecimalMin.class)
        || MetaAnnotations.isPresent(field, jakarta.validation.constraints.DecimalMax.class);
  }

  private static boolean isFluxReturning(Method method) {
    return Flux.class.isAssignableFrom(method.getReturnType());
  }

  private FieldActionCollector() {}

  /** A {@code List<X>} whose element type is a UI component — rendered, never edited as rows. */
  private static boolean isComponentList(java.lang.reflect.Field field) {
    if (!(field.getGenericType() instanceof java.lang.reflect.ParameterizedType parameterized)
        || parameterized.getActualTypeArguments().length != 1) {
      return false;
    }
    var element = parameterized.getActualTypeArguments()[0];
    if (element instanceof java.lang.reflect.WildcardType wildcard
        && wildcard.getUpperBounds().length == 1) {
      element = wildcard.getUpperBounds()[0];
    }
    return element instanceof Class<?> type
        && io.mateu.uidl.fluent.Component.class.isAssignableFrom(type);
  }

  /** A {@code @Button(forGrid)} method: an action of a grid's bulk bar. */
  static boolean isBulkBarAction(java.lang.reflect.Method method) {
    var ann = MetaAnnotations.find(method, Button.class);
    return ann != null && !ann.forGrid().isBlank();
  }
}
